/* eslint-env node */
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createRequire} from "node:module";
import test from "node:test";

const require = createRequire(import.meta.url);
const {
  addPictureInPictureToActivity,
  addPictureInPictureToManifest,
  EVENT_NAME,
} = require("../plugins/android/withPictureInPicture.js");

const activity = `package com.duell10111.reacttube
import android.os.Bundle

import com.facebook.react.ReactActivity

class MainActivity : ReactActivity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(null)
  }
}
`;

const manifest = configChanges => ({
  manifest: {
    application: [
      {
        $: {"android:name": ".MainApplication"},
        activity: [
          {
            $: {
              "android:name": ".MainActivity",
              ...(configChanges && {"android:configChanges": configChanges}),
            },
            "intent-filter": [
              {
                action: [{$: {"android:name": "android.intent.action.MAIN"}}],
                category: [
                  {$: {"android:name": "android.intent.category.LAUNCHER"}},
                ],
              },
            ],
          },
        ],
      },
    ],
  },
});

const mainActivity = result => result.manifest.application[0].activity[0].$;

test("adds the picture-in-picture overrides once", () => {
  const once = addPictureInPictureToActivity(activity);
  assert.equal(addPictureInPictureToActivity(once), once);
  assert.equal(once.match(/fun onPictureInPictureModeChanged/g).length, 1);
  for (const line of [
    "import android.content.res.Configuration",
    "import androidx.lifecycle.Lifecycle",
    "import com.facebook.react.bridge.Arguments",
  ]) {
    assert.equal(once.split(line).length, 2, line);
  }
  assert.ok(once.startsWith("package com.duell10111.reacttube\n"));
});

test("does not import what another plugin already imported", () => {
  const src = activity.replace(
    "import android.os.Bundle",
    "import android.content.res.Configuration\nimport android.os.Bundle",
  );
  const result = addPictureInPictureToActivity(src);
  assert.equal(
    result.split("import android.content.res.Configuration").length,
    2,
  );
});

test("the activity and the hook use the same event", () => {
  const hook = readFileSync(
    new URL("../src/hooks/video/usePictureInPicture.ts", import.meta.url),
    "utf8",
  );
  assert.ok(hook.includes(`"${EVENT_NAME}"`));
  assert.ok(addPictureInPictureToActivity(activity).includes(EVENT_NAME));
});

test("the manifest allows the window and keeps the activity alive", () => {
  const attributes = mainActivity(
    addPictureInPictureToManifest(manifest("keyboard|orientation")),
  );
  assert.equal(attributes["android:supportsPictureInPicture"], "true");
  assert.deepEqual(attributes["android:configChanges"].split("|"), [
    "keyboard",
    "orientation",
    "screenLayout",
    "screenSize",
    "smallestScreenSize",
  ]);
});

test("a manifest without config changes gets them", () => {
  const attributes = mainActivity(addPictureInPictureToManifest(manifest()));
  assert.equal(
    attributes["android:configChanges"],
    "orientation|screenLayout|screenSize|smallestScreenSize",
  );
});
