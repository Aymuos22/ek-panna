The browser part of `@sarvam/voice-agents-sdk` 0.0.42 by Sarvam (MIT, see LICENSE), copied on 26 Dec 2026.

It is copied because installing the package also brings Node-only parts, some of which need compiling. Two changes:
`utils/socket.js` no longer looks for the Node package `ws`, and `modules/socket-manager.js` no longer writes the address
of a call to the console. To update, copy the same files from `dist` and make both changes again.
