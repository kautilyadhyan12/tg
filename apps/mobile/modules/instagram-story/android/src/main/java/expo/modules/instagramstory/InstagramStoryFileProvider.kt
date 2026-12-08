package expo.modules.instagramstory

import androidx.core.content.FileProvider

/** Hands Instagram a share card's pictures from the app's cache (its own name, so no other package's provider is needed). */
class InstagramStoryFileProvider : FileProvider()
