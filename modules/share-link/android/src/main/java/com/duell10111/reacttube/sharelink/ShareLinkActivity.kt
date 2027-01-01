package com.duell10111.reacttube.sharelink

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.os.Bundle

/**
 * Share target for links from other apps. React Native only reports the data
 * URI of VIEW intents to JavaScript, so the shared text is forwarded to the app
 * as a `reacttube://open?url=…` link; `src/navigation/deepLinks.ts` finds the
 * YouTube address in it.
 */
class ShareLinkActivity : Activity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)

    val text = intent.getStringExtra(Intent.EXTRA_TEXT).orEmpty()
    val link = Uri.Builder()
      .scheme("reacttube")
      .authority("open")
      .appendQueryParameter("url", text)
      .build()
    startActivity(
      Intent(Intent.ACTION_VIEW, link)
        .setPackage(packageName)
        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    )
    // A Theme.NoDisplay activity has to finish before onCreate returns.
    finish()
  }
}
