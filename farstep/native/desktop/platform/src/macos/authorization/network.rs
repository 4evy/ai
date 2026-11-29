use std::net::{SocketAddr, TcpStream};
use std::time::Duration;

use objc2::MainThreadMarker;
use objc2_foundation::NSProcessInfo;

use super::{ask_text, choice};

pub(super) fn request(mtm: MainThreadMarker) {
    if NSProcessInfo::processInfo()
        .operatingSystemVersion()
        .majorVersion
        < 15
    {
        return;
    }
    loop {
        let Some(input) = ask_text(
            mtm,
            "Connect to a local service?",
            "Enter the IP address and TCP port of a service you intend to use on your Wi-Fi or \
             Ethernet network. Farstep will connect once and disconnect without signing in or \
             sending application data. If macOS asks, Local Network approval covers this app’s \
             local network connections, not just this device.",
            "192.168.1.20:22 or [IPv6]:port",
            "Connect",
        ) else {
            return;
        };
        let Ok(target) = input.trim().parse::<SocketAddr>() else {
            choice(
                mtm,
                "Include an IP address and port",
                "For example: 192.168.1.20:22",
                &["OK"],
            );
            continue;
        };
        let ip = target.ip().to_canonical();
        if target.port() == 0 || ip.is_loopback() || ip.is_unspecified() || ip.is_multicast() {
            choice(
                mtm,
                "Choose a device on your LAN",
                "Enter another device’s unicast IP and service port.",
                &["OK"],
            );
            continue;
        }
        let result = match TcpStream::connect_timeout(&target, Duration::from_secs(3)) {
            Ok(_) => format!(
                "Connected to {target} and disconnected. This checks reachability of this \
                 service, not your privacy settings."
            ),
            Err(err) => format!(
                "Could not connect to {target}: {err}. This is not proof of a denial. Check the \
                 service address and Privacy & Security → Local Network → Farstep before trying \
                 the connection in a job."
            ),
        };
        choice(mtm, "Local connection result", &result, &["Continue"]);
        return;
    }
}
