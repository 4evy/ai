use clap::Parser;
#[cfg(feature = "desktop")]
use farstep_desktop_platform::{clipboard_worker, daemon, inspect, workspace};
use farstep_protocol::Result;
#[cfg(feature = "systemd")]
use farstep_systemd as systemd;

#[derive(Parser)]
enum Cli {
    #[cfg(feature = "systemd")]
    /// Query and control systemd through its native D-Bus interfaces
    Systemd(systemd::Command),
    #[cfg(feature = "desktop")]
    /// Serve desktop tools over the private Unix socket
    Daemon,
    #[cfg(feature = "desktop")]
    /// Inspect Wayland capabilities without starting a session or requesting
    /// access
    Inspect,
    #[cfg(feature = "desktop")]
    /// Clipboard ownership helpers
    #[command(subcommand)]
    Clipboard(Clipboard),
    #[cfg(feature = "desktop")]
    /// Inspect and control isolated desktop workspaces
    #[command(subcommand)]
    Workspace(Workspace),
}

#[cfg(feature = "desktop")]
#[derive(clap::Subcommand)]
enum Clipboard {
    /// Own a data-control clipboard selection supplied on stdin
    Worker,
}

#[cfg(feature = "desktop")]
#[derive(clap::Subcommand)]
enum Workspace {
    /// Run a command in an isolated desktop workspace
    Run {
        #[arg(last = true, required = true, num_args = 1.., value_name = "EXECUTABLE [ARGUMENTS]")]
        arguments: Vec<String>,
    },
    /// Inspect the active workspace adapter, including the private COSMIC
    /// desktop
    Inspect,
    /// Count live workspace scopes, including the private COSMIC desktop
    Busy,
    /// Attach to the workspace scope and exec the isolated command
    Child {
        id: String,
        #[arg(last = true, required = true, num_args = 1.., value_name = "EXECUTABLE [ARGUMENTS]")]
        arguments: Vec<String>,
    },
    /// Restore the trusted socket only after the private bus daemon starts
    #[command(hide = true)]
    App {
        #[arg(last = true, required = true, num_args = 1.., value_name = "EXECUTABLE [ARGUMENTS]")]
        arguments: Vec<String>,
    },
}

pub(crate) async fn run() -> Result<i32> {
    match Cli::parse() {
        #[cfg(feature = "systemd")]
        Cli::Systemd(command) => command.run().await,
        #[cfg(feature = "desktop")]
        Cli::Daemon => daemon().await.map(|()| 0).map_err(Into::into),
        #[cfg(feature = "desktop")]
        Cli::Inspect => {
            println!("{}", inspect().await?);
            Ok(0)
        }
        #[cfg(feature = "desktop")]
        Cli::Clipboard(Clipboard::Worker) => clipboard_worker().map(|()| 0).map_err(Into::into),
        #[cfg(feature = "desktop")]
        Cli::Workspace(command) => {
            match command {
                Workspace::Run { arguments } => {
                    return workspace::run(&arguments).await.map_err(Into::into);
                }
                Workspace::Inspect => println!("{}", workspace::inspect().await?),
                Workspace::Busy => println!("{}", workspace::busy().await?),
                Workspace::Child { id, arguments } => workspace::child(&id, &arguments).await?,
                Workspace::App { arguments } => workspace::app(&arguments)?,
            }
            Ok(0)
        }
    }
}
