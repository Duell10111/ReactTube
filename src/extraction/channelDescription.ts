interface ChannelDescriptionSource {
  metadata: {description?: string};
  page?: {
    metadata?: {is_node: boolean; item(): unknown};
  };
}

/**
 * Returns the full channel description.
 *
 * youtubei.js merges the microformat over the channel metadata, so
 * `channel.metadata.description` holds the SEO text: cut at 160 characters
 * with "..." and without line breaks. The untouched text is still on the
 * page's `ChannelMetadata` node.
 */
export function getChannelDescription(channel: ChannelDescriptionSource) {
  const pageMetadata = channel.page?.metadata;
  const node = pageMetadata?.is_node
    ? (pageMetadata.item() as {type?: string; description?: unknown} | null)
    : undefined;
  if (
    node?.type === "ChannelMetadata" &&
    typeof node.description === "string" &&
    node.description.trim()
  ) {
    return node.description;
  }
  return channel.metadata.description;
}
