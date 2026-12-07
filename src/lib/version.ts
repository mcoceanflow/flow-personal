/**
 * Version of the app's code, shown in Settings so the owner can confirm his phone has
 * the latest over-the-air update. Bump it with every change pushed to main:
 *  - patch (0.2.0 -> 0.2.1) for fixes and small changes,
 *  - minor (0.2.x -> 0.3.0) when a new phase / feature set ships.
 *
 * This is NOT app.json's "version". That one is the installed build's version, and the
 * update runtime is tied to it (runtimeVersion policy "appVersion"), so changing it
 * stops over-the-air updates reaching the phone until a new TestFlight build is installed.
 * Only bump app.json's version together with a new native build.
 */
export const APP_VERSION = '0.10.1';
