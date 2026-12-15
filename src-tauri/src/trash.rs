//! Delete file (Stage R, Part 2): music files go to the Windows Recycle Bin, never anywhere else.
//!
//! The shell deletes a file for good when its volume has no Recycle Bin, when the bin is turned off, or when the file
//! is larger than the bin. So all of that is checked first, and such a file is skipped. Only the given files are
//! touched: no folders, covers or anything next to them.

use serde::Serialize;
use std::path::Path;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Reason {
    /// playing, or already loaded to play next
    Playing,
    InUse,
    Denied,
    NotLocal,
    /// the bin is off for this drive, or too small for the file
    NoBin,
    NotFound,
    /// the shell refused for another reason (e.g. a path longer than it takes)
    Failed,
}

#[cfg(windows)]
mod win {
    use super::Reason;
    use std::os::windows::ffi::OsStrExt;
    use std::path::Path;
    use windows_sys::Win32::Storage::FileSystem::{GetDriveTypeW, GetVolumeNameForVolumeMountPointW, GetVolumePathNameW};
    use windows_sys::Win32::System::Registry::{RegGetValueW, HKEY, HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE, RRF_RT_REG_DWORD};
    use windows_sys::Win32::UI::Shell::{
        SHFileOperationW, SHQueryRecycleBinW, FOF_ALLOWUNDO, FOF_NOCONFIRMATION, FOF_NOERRORUI, FOF_NO_CONNECTED_ELEMENTS, FOF_SILENT, FOF_WANTNUKEWARNING, FO_DELETE, SHFILEOPSTRUCTW,
        SHQUERYRBINFO,
    };

    const DRIVE_FIXED: u32 = 3;
    const BITBUCKET: &str = r"Software\Microsoft\Windows\CurrentVersion\Explorer\BitBucket";
    const POLICY: &str = r"Software\Microsoft\Windows\CurrentVersion\Policies\Explorer";

    fn wide(s: impl AsRef<std::ffi::OsStr>) -> Vec<u16> {
        s.as_ref().encode_wide().chain(Some(0)).collect()
    }

    fn dword(root: HKEY, key: &str, name: &str) -> Option<u32> {
        let (mut v, mut size) = (0u32, 4u32);
        let r = unsafe { RegGetValueW(root, wide(key).as_ptr(), wide(name).as_ptr(), RRF_RT_REG_DWORD, std::ptr::null_mut(), &mut v as *mut u32 as *mut _, &mut size) };
        (r == 0).then_some(v)
    }

    /// Err when this file would not land in a Recycle Bin. Anything that can't be read counts as "no bin".
    pub fn check_bin(path: &Path, size: u64) -> Result<(), Reason> {
        let mut root = [0u16; 261];
        if unsafe { GetVolumePathNameW(wide(path).as_ptr(), root.as_mut_ptr(), root.len() as u32) } == 0 {
            return Err(Reason::NotLocal);
        }
        if unsafe { GetDriveTypeW(root.as_ptr()) } != DRIVE_FIXED {
            return Err(Reason::NotLocal);
        }
        let mut name = [0u16; 64];
        if unsafe { GetVolumeNameForVolumeMountPointW(root.as_ptr(), name.as_mut_ptr(), name.len() as u32) } == 0 {
            return Err(Reason::NoBin);
        }
        let name = String::from_utf16_lossy(&name);
        let guid = name.find('{').zip(name.find('}')).map(|(a, b)| name[a..=b].to_string()).ok_or(Reason::NoBin)?;
        // makes sure the bin of a drive that never had one is set up, and that it answers
        let mut info: SHQUERYRBINFO = unsafe { std::mem::zeroed() };
        info.cbSize = std::mem::size_of::<SHQUERYRBINFO>() as u32;
        if unsafe { SHQueryRecycleBinW(root.as_ptr(), &mut info) } < 0 {
            return Err(Reason::NoBin);
        }
        let on = |v: Option<u32>| v.unwrap_or(0) != 0;
        if on(dword(HKEY_CURRENT_USER, POLICY, "NoRecycleFiles")) || on(dword(HKEY_LOCAL_MACHINE, POLICY, "NoRecycleFiles")) {
            return Err(Reason::NoBin);
        }
        if on(dword(HKEY_CURRENT_USER, BITBUCKET, "UseGlobalSettings")) && on(dword(HKEY_CURRENT_USER, BITBUCKET, "NukeOnDelete")) {
            return Err(Reason::NoBin);
        }
        let key = format!(r"{BITBUCKET}\Volume\{guid}");
        let (Some(nuke), Some(mb)) = (dword(HKEY_CURRENT_USER, &key, "NukeOnDelete"), dword(HKEY_CURRENT_USER, &key, "MaxCapacity")) else {
            return Err(Reason::NoBin);
        };
        if nuke != 0 || size >= mb as u64 * 1024 * 1024 {
            return Err(Reason::NoBin);
        }
        Ok(())
    }

    /// Opens the file for deletion only, to learn the reason when that is not possible.
    pub fn check_access(path: &Path) -> Result<(), Reason> {
        use std::os::windows::fs::OpenOptionsExt;
        const DELETE: u32 = 0x0001_0000;
        std::fs::OpenOptions::new().access_mode(DELETE).share_mode(7).open(path).map(|_| ()).map_err(|e| reason(e.raw_os_error().unwrap_or(0)))
    }

    fn reason(code: i32) -> Reason {
        match code {
            2 | 3 => Reason::NotFound,
            5 | 0x78 => Reason::Denied,
            32 | 33 => Reason::InUse,
            _ => Reason::Failed,
        }
    }

    pub fn shell_recycle(path: &Path) -> Result<(), Reason> {
        let mut from = wide(path);
        from.push(0); // the list ends with an empty string
        let mut op: SHFILEOPSTRUCTW = unsafe { std::mem::zeroed() };
        op.wFunc = FO_DELETE;
        op.pFrom = from.as_ptr();
        // WANTNUKEWARNING: if Windows still meant to delete for good, it has to ask instead of doing it silently
        op.fFlags = (FOF_ALLOWUNDO | FOF_NOCONFIRMATION | FOF_SILENT | FOF_NOERRORUI | FOF_NO_CONNECTED_ELEMENTS | FOF_WANTNUKEWARNING) as u16;
        let r = unsafe { SHFileOperationW(&mut op) };
        if r != 0 {
            return Err(reason(r));
        }
        if op.fAnyOperationsAborted != 0 || path.exists() {
            return Err(Reason::Failed);
        }
        Ok(())
    }
}

/// Moves one file to the Recycle Bin, or says why not (the file is then untouched).
#[cfg(windows)]
pub fn recycle(path: &Path) -> Result<(), Reason> {
    let md = std::fs::metadata(path).map_err(|e| if e.kind() == std::io::ErrorKind::PermissionDenied { Reason::Denied } else { Reason::NotFound })?;
    if !md.is_file() || !path.is_absolute() {
        return Err(Reason::NotFound);
    }
    win::check_bin(path, md.len())?;
    if md.permissions().readonly() {
        return Err(Reason::Denied); // the shell would take it without a word
    }
    win::check_access(path)?;
    win::shell_recycle(path)
}

#[cfg(not(windows))]
pub fn recycle(_path: &Path) -> Result<(), Reason> {
    Err(Reason::NoBin)
}

/// Runs `f` on a thread of its own with COM set up for the shell.
pub fn on_shell_thread<T: Send>(f: impl FnOnce() -> T + Send) -> T {
    std::thread::scope(|s| {
        s.spawn(|| {
            #[cfg(windows)]
            unsafe {
                windows_sys::Win32::System::Com::CoInitializeEx(std::ptr::null(), windows_sys::Win32::System::Com::COINIT_APARTMENTTHREADED as u32);
            }
            let r = f();
            #[cfg(windows)]
            unsafe {
                windows_sys::Win32::System::Com::CoUninitialize();
            }
            r
        })
        .join()
        .unwrap_or_else(|e| std::panic::resume_unwind(e))
    })
}

#[cfg(all(test, windows))]
pub mod tests {
    use super::*;
    use std::path::PathBuf;

    /// The Recycle Bin's record of `path`: (its $I file, its $R file).
    pub fn in_bin(path: &Path) -> Option<(PathBuf, PathBuf)> {
        let full: Vec<u8> = path.to_string_lossy().encode_utf16().flat_map(|c| c.to_le_bytes()).collect();
        let drive = path.components().next()?.as_os_str().to_string_lossy().to_string();
        for user in std::fs::read_dir(format!(r"{drive}\$Recycle.Bin")).ok()?.flatten() {
            for f in std::fs::read_dir(user.path()).into_iter().flatten().flatten() {
                let name = f.file_name().to_string_lossy().to_string();
                if name.starts_with("$I") && std::fs::read(f.path()).is_ok_and(|b| b.windows(full.len()).any(|w| w == full)) {
                    return Some((f.path(), f.path().with_file_name(name.replacen("$I", "$R", 1))));
                }
            }
        }
        None
    }

    /// Takes a test file out of the bin again (only the one made by the test).
    pub fn forget_in_bin(path: &Path) {
        if let Some((i, r)) = in_bin(path) {
            let _ = std::fs::remove_file(r);
            let _ = std::fs::remove_file(i);
        }
    }

    #[test]
    fn recycles_or_says_why() {
        use std::os::windows::fs::OpenOptionsExt;
        let dir = std::env::temp_dir().join(format!("xcmp-trash-{}", std::process::id()));
        let _ = std::fs::create_dir_all(&dir);
        let dir = dir.canonicalize().map(|d| PathBuf::from(d.to_string_lossy().trim_start_matches(r"\\?\"))).unwrap();
        let f = |n: &str| {
            std::fs::write(dir.join(n), n).unwrap();
            dir.join(n)
        };
        let (a, held, ro, cover) = (f("a ö ☃.flac"), f("held.flac"), f("ro.flac"), f("cover.jpg"));
        assert_eq!(on_shell_thread(|| recycle(&a)), Ok(()));
        assert!(!a.exists());
        let (_, kept) = in_bin(&a).expect("the file is in the Recycle Bin, not gone");
        assert_eq!(std::fs::read_to_string(kept).unwrap(), "a ö ☃.flac");
        forget_in_bin(&a);

        let hold = std::fs::OpenOptions::new().read(true).share_mode(1).open(&held).unwrap(); // no delete sharing
        assert_eq!(recycle(&held), Err(Reason::InUse));
        drop(hold);
        let mut p = std::fs::metadata(&ro).unwrap().permissions();
        p.set_readonly(true);
        std::fs::set_permissions(&ro, p.clone()).unwrap();
        assert_eq!(recycle(&ro), Err(Reason::Denied));
        assert_eq!(recycle(&dir.join("none.flac")), Err(Reason::NotFound));
        assert_eq!(recycle(&dir), Err(Reason::NotFound), "never a folder");
        // larger than any bin; a network path
        assert_eq!(win::check_bin(&held, u64::MAX), Err(Reason::NoBin));
        assert_eq!(win::check_bin(Path::new(r"\\localhost\C$\x.flac"), 1), Err(Reason::NotLocal));
        assert!(held.exists() && ro.exists() && cover.exists());
        #[allow(clippy::permissions_set_readonly_false)]
        p.set_readonly(false);
        std::fs::set_permissions(&ro, p).unwrap();
        let _ = std::fs::remove_dir_all(&dir);
    }
}
