import {registerRootComponent} from "expo";

const App = require("./App").default;
const {
  defineNewVideoTask,
} = require("./src/notifications/newVideoNotifications");
const {setupMusicPlayer} = require("./src/utils/music/MusicInit");
const {
  registerMusicPlaybackSession,
} = require("./src/utils/music/MusicService");

if (setupMusicPlayer()) {
  registerMusicPlaybackSession();
}
defineNewVideoTask();
registerRootComponent(App);
