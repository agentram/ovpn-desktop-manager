# Architecture

The React frontend calls the Wails Go host. The host verifies the bundled
worker and uses its versioned machine protocol. The worker owns SSH, the
operator workspace, and server mutations. A development build uses the same
pin for the worker and bundled server runtime. [Design and command coverage](design/desktop/README.md).

The application source and the pinned core are combined only in the ignored
build directory. The public OVPN repository publishes the CLI and server
components. The application jobs run in this repository.
