use std::path::Path;

use objc2::MainThreadMarker;
use objc2_app_kit::NSAlertSecondButtonReturn;
use objc2_foundation::{
    NSArray, NSFileManager, NSNumber, NSSearchPathDirectory, NSSearchPathDomainMask, NSURL,
    NSURLResourceKey, NSURLVolumeIsEjectableKey, NSURLVolumeIsInternalKey, NSURLVolumeIsLocalKey,
    NSURLVolumeIsRemovableKey, NSVolumeEnumerationOptions,
};
use rustix::fs::{Dir, Mode, OFlags, open};

use super::{ask_text, choice};

fn open_directory(mtm: MainThreadMarker, path: &Path) {
    // Listing can be denied even after open succeeds; never inspect the entry
    let flags = OFlags::RDONLY | OFlags::DIRECTORY | OFlags::NOFOLLOW | OFlags::CLOEXEC;
    let read = open(path, flags, Mode::empty())
        .and_then(Dir::new)
        .and_then(|mut dir| dir.read().transpose());
    if let Err(error) = read {
        choice(
            mtm,
            "Farstep could not read this directory",
            &format!(
                "macOS reported: {error}. If access was denied, review Farstep in Privacy & \
                 Security → Files & Folders for this location. For protected data, choose only \
                 the needed folder in Full Disk Access if offered. Setup will continue."
            ),
            &["Continue"],
        );
    }
}

fn eligible_volume(url: &NSURL) -> bool {
    let flag = |key: &NSURLResourceKey| {
        let mut value = None;
        // SAFETY: The out parameter receives an Objective-C object. Check its
        // dynamic type before interpreting it as a volume property
        unsafe { url.getResourceValue_forKey_error(&mut value, key) }.ok()?;
        Some(value?.downcast::<NSNumber>().ok()?.boolValue())
    };
    // SAFETY: These Foundation resource keys are immutable NSString constants
    unsafe {
        match flag(NSURLVolumeIsLocalKey) {
            Some(false) => true,
            Some(true) => {
                flag(NSURLVolumeIsInternalKey) == Some(false)
                    && (flag(NSURLVolumeIsRemovableKey) == Some(true)
                        || flag(NSURLVolumeIsEjectableKey) == Some(true))
            }
            None => false,
        }
    }
}

fn request_volumes(mtm: MainThreadMarker, manager: &NSFileManager) {
    while let Some(input) = ask_text(
        mtm,
        "Request access to a mounted volume?",
        "Enter the exact mount point of a visible removable disk or network share you want \
         Farstep to access. Farstep will start a directory listing and discard the result. It \
         won’t open files, save names, or mount anything. macOS may ask about access to the whole \
         volume category. Enter another volume afterward, or skip to continue setup.",
        "/Volumes/My Drive",
        "Open Read-Only",
    ) {
        let path = Path::new(&input);
        let volumes = manager.mountedVolumeURLsIncludingResourceValuesForKeys_options(
            Some(&NSArray::new()),
            NSVolumeEnumerationOptions::SkipHiddenVolumes,
        );
        let selected = volumes.and_then(|volumes| {
            (0..volumes.count()).find_map(|i| {
                let url = volumes.objectAtIndex(i);
                let mounted = url.to_file_path()?;
                (mounted != Path::new("/") && mounted == path && eligible_volume(&url))
                    .then_some(mounted)
            })
        });
        if let Some(mounted) = selected {
            open_directory(mtm, &mounted);
        } else {
            choice(
                mtm,
                "No eligible mounted volume",
                "Use the full mount point of a visible network share or external removable or \
                 ejectable volume, not a subfolder or server URL. Internal disks and volumes \
                 macOS cannot identify are skipped.",
                &["Continue"],
            );
        }
    }
}

pub(super) fn request(mtm: MainThreadMarker) {
    let manager = NSFileManager::defaultManager();
    for (name, directory) in [
        ("Desktop", NSSearchPathDirectory::DesktopDirectory),
        ("Documents", NSSearchPathDirectory::DocumentDirectory),
        ("Downloads", NSSearchPathDirectory::DownloadsDirectory),
    ] {
        let urls =
            manager.URLsForDirectory_inDomains(directory, NSSearchPathDomainMask::UserDomainMask);
        let Some(path) = urls.firstObject().and_then(|url| url.to_file_path()) else {
            choice(
                mtm,
                &format!("{name} location unavailable"),
                "macOS did not provide a directory path. Farstep will skip this folder.",
                &["Continue"],
            );
            continue;
        };
        if choice(
            mtm,
            &format!("Request access to {name}?"),
            &format!(
                "Farstep will start a directory listing at {path:?} and discard the result \
                 without opening files or saving names. macOS may ask whether Farstep can access \
                 your {name} folder. An existing decision may apply without a prompt."
            ),
            &["Skip", "Open Read-Only"],
        ) == NSAlertSecondButtonReturn
        {
            open_directory(mtm, &path);
        }
    }
    request_volumes(mtm, &manager);
}
