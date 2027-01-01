import {StyleSheet, View} from "react-native";

import type {SegmentMark} from "@/utils/sponsorBlockModel";

/** Colours the SponsorBlock segments on a seek bar; fills its parent. */
export default function SegmentMarks({marks}: {marks: SegmentMark[]}) {
  return (
    <View pointerEvents={"none"} style={StyleSheet.absoluteFill}>
      {marks.map(mark => (
        <View
          key={mark.id}
          style={[
            styles.mark,
            {
              left: `${mark.start * 100}%`,
              width: `${mark.width * 100}%`,
              backgroundColor: mark.color,
            },
          ]}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  mark: {
    position: "absolute",
    top: 0,
    bottom: 0,
    // A segment of a few seconds stays visible in a long video.
    minWidth: 2,
  },
});
