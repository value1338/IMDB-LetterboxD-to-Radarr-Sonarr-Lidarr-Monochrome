/* Chrome MV3 service worker entry point.
   Imports the shared background logic via importScripts.
   Uses webextension-polyfill to provide browser.* API compatibility. */

importScripts('lib/browser-polyfill.min.js', 'lib/constants.js', 'background.js');
