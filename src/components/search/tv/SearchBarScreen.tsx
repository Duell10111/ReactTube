import React, {useEffect} from "react";
import {StyleSheet, TVEventControl, View} from "react-native";
import {RnNativeSearchBarView} from "rn-native-search-bar";

import {useTranslation} from "@/localization";
import {useAppTheme} from "@/ui/theme";

interface SearchBarScreenProps {
  hints: string[];
  performSearch(text: string): void;
  /** The filters and results shown below the search field. */
  children: React.ReactNode;
}

export function SearchBarScreen({
  hints,
  performSearch,
  children,
}: SearchBarScreenProps) {
  const {t} = useTranslation();
  const {theme} = useAppTheme();

  useEffect(() => {
    TVEventControl.disableGestureHandlersCancelTouches();
    return () => TVEventControl.enableGestureHandlersCancelTouches();
  }, []);

  return (
    <View style={styles.container}>
      <RnNativeSearchBarView
        style={[styles.searchBar, {backgroundColor: theme.colors.surface}]}
        placeholder={t("search.placeholder")}
        searchHints={hints}
        onSearchTextChanged={event => performSearch(event.nativeEvent.text)}
        onSearchButtonClicked={event => performSearch(event.nativeEvent.text)}
        onSearchTextEditEndedEvent={event => {
          performSearch(event.nativeEvent.text);
        }}>
        <View style={styles.container}>{children}</View>
      </RnNativeSearchBarView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  searchBar: {
    width: "100%",
    height: "100%",
  },
});
