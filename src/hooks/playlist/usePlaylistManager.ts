import {useAccountContext} from "@/context/AccountContext";
import {combineLocalWithServerPlaylistManager} from "@/hooks/playlist/combineLocalWithServerPlaylistManager";
import useLocalPlaylistManager from "@/hooks/playlist/useLocalPlaylistManager";
import useYTServerPlaylistManager from "@/hooks/playlist/useYTServerPlaylistManager";

export default function usePlaylistManager() {
  const {signedIn} = useAccountContext();

  const server = useYTServerPlaylistManager();
  const local = useLocalPlaylistManager();

  // return server;
  return signedIn
    ? combineLocalWithServerPlaylistManager(server, local)
    : local;
}
