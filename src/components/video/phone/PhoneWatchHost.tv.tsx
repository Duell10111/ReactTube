/**
 * TV opens videos through the video route and has no mini player, so there
 * is no watch host. This also keeps the phone player's native modules (screen
 * orientation, sensors) out of the TV bundle.
 */
export default function PhoneWatchHost() {
  return null;
}
