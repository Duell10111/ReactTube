// plugins/android/withPictureInPicture.js
const {
  AndroidConfig,
  withAndroidManifest,
  withMainActivity,
} = require("@expo/config-plugins");
const {
  mergeContents,
} = require("@expo/config-plugins/build/utils/generateCode");

/**
 * Lets the phone player continue in Android's picture-in-picture window.
 *
 * In picture in picture the activity is paused but still visible. React Native
 * only knows "resumed" and "paused" and stops mounting views and running timers
 * for a paused activity, so the small window would freeze: the player could not
 * be laid out for it, and autoplay could not start the next video. The activity
 * therefore resumes React Native while the window is shown and pauses it again
 * once the activity is stopped (window closed, screen off).
 *
 * JavaScript hears about the window through the device event below, see
 * `src/hooks/video/usePictureInPicture.ts`.
 */
const TAG = "reacttube-picture-in-picture";
const EVENT_NAME = "ReactTubePictureInPictureChanged";

const activityOverrides = `  // React Native runs although the activity is paused.
  private var resumedForPictureInPicture = false

  override fun onPictureInPictureModeChanged(
      isInPictureInPictureMode: Boolean,
      newConfig: Configuration
  ) {
    super.onPictureInPictureModeChanged(isInPictureInPictureMode, newConfig)
    val host = reactHost ?: return
    if (isInPictureInPictureMode && !lifecycle.currentState.isAtLeast(Lifecycle.State.RESUMED)) {
      resumedForPictureInPicture = true
      host.onHostResume(this)
    }
    // Closing the window stops the activity first; going back to the full app
    // leaves it at least started.
    val closed =
        !isInPictureInPictureMode && !lifecycle.currentState.isAtLeast(Lifecycle.State.STARTED)
    host.currentReactContext?.emitDeviceEvent(
        "${EVENT_NAME}",
        Arguments.createMap().apply {
          putBoolean("active", isInPictureInPictureMode)
          putBoolean("closed", closed)
        })
  }

  override fun onResume() {
    resumedForPictureInPicture = false
    super.onResume()
  }

  override fun onPause() {
    super.onPause()
    // The window is already open, e.g. the system resumed the activity for a
    // moment when the screen was turned on.
    if (isInPictureInPictureMode) {
      resumedForPictureInPicture = true
      reactHost?.onHostResume(this)
    }
  }

  override fun onStop() {
    if (resumedForPictureInPicture) {
      resumedForPictureInPicture = false
      reactHost?.onHostPause(this)
    }
    super.onStop()
  }

  override fun onStart() {
    super.onStart()
    // The screen was turned off and on again with the window still open.
    if (isInPictureInPictureMode) {
      resumedForPictureInPicture = true
      reactHost?.onHostResume(this)
    }
  }`;

const IMPORTS = [
  "import android.content.res.Configuration",
  "import androidx.lifecycle.Lifecycle",
  "import com.facebook.react.bridge.Arguments",
];

function addImports(src) {
  return IMPORTS.reduce(
    (contents, line) =>
      contents.includes(line)
        ? contents
        : contents.replace(/^(package [^\n]+\n)/, `$1\n${line}\n`),
    src,
  );
}

function addPictureInPictureToActivity(src) {
  return mergeContents({
    tag: TAG,
    src: addImports(src),
    newSrc: activityOverrides,
    anchor: /^class MainActivity\b.*\{$/m,
    offset: 1,
    comment: "//",
  }).contents;
}

function addPictureInPictureToManifest(manifest) {
  const activity = AndroidConfig.Manifest.getMainActivityOrThrow(manifest);
  activity.$["android:supportsPictureInPicture"] = "true";
  // Without these the window change would recreate the activity.
  const changes = new Set(
    (activity.$["android:configChanges"] ?? "").split("|").filter(Boolean),
  );
  for (const change of [
    "orientation",
    "screenLayout",
    "screenSize",
    "smallestScreenSize",
  ]) {
    changes.add(change);
  }
  activity.$["android:configChanges"] = [...changes].join("|");
  return manifest;
}

const withPictureInPicture = config => {
  config = withAndroidManifest(config, config => {
    config.modResults = addPictureInPictureToManifest(config.modResults);
    return config;
  });
  return withMainActivity(config, config => {
    config.modResults.contents = addPictureInPictureToActivity(
      config.modResults.contents,
    );
    return config;
  });
};

module.exports = withPictureInPicture;
module.exports.addPictureInPictureToActivity = addPictureInPictureToActivity;
module.exports.addPictureInPictureToManifest = addPictureInPictureToManifest;
module.exports.EVENT_NAME = EVENT_NAME;
