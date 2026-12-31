import {RouteProp, useNavigation, useRoute} from "@react-navigation/native";
import {NativeStackNavigationProp} from "@react-navigation/native-stack";
import _ from "lodash";
import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {Platform, StyleSheet, View} from "react-native";
import {SearchBarCommands} from "react-native-screens";

import {SearchBarSuggestions} from "@/components/search/SearchBarSuggestions";
import {SearchFilterBar} from "@/components/search/SearchFilterBar";
import {SearchResultFeed} from "@/components/search/SearchResultFeed";
import {
  arrangeSearchResults,
  defaultSearchFilters,
  hasActiveFilters,
  type SearchFilterSelection,
  toSearchFilters,
} from "@/components/search/searchFilterModel";
import {SearchBarScreen} from "@/components/search/tv/SearchBarScreen";
import useSearchScreen from "@/hooks/useSearchScreen";
import {useTranslation} from "@/localization";
import {RootStackParamList} from "@/navigation/RootStackNavigator";
import {useAppTheme} from "@/ui/theme";
import Logger from "@/utils/Logger";

const LOGGER = Logger.extend("SEARCH_SCREEN");

/** Time without input before the typed term is searched for. */
const searchDebounce = 1000;

export default function SearchScreen() {
  const {
    search,
    query,
    fetchMore,
    searchSuggestions,
    parsedSearchResults,
    loading,
    error,
  } = useSearchScreen();
  const [searchText, setSearchText] = useState("");
  const [hints, setHints] = useState<string[]>([]);
  const {t} = useTranslation();
  const {theme} = useAppTheme();

  const navigation =
    useNavigation<NativeStackNavigationProp<RootStackParamList>>();

  const [filters, setFilters] = useState(defaultSearchFilters);
  // The debounced search is created once, so it reads what can change from refs.
  const filtersRef = useRef(filters);
  const searchRef = useRef(search);
  searchRef.current = search;
  // The term of the latest search, including one that is still debounced.
  const requestedText = useRef("");

  const debouncedSearch = useRef(
    _.debounce((text: string) => {
      searchRef
        .current(text, toSearchFilters(filtersRef.current))
        .catch(LOGGER.warn);
    }, searchDebounce),
  ).current;

  const changeFilters = useCallback(
    (nextFilters: SearchFilterSelection) => {
      const changed = !_.isEqual(
        toSearchFilters(filtersRef.current),
        toSearchFilters(nextFilters),
      );
      filtersRef.current = nextFilters;
      setFilters(nextFilters);
      if (!changed) {
        return;
      }
      debouncedSearch.cancel();
      searchRef
        .current(requestedText.current, toSearchFilters(nextFilters), true)
        .catch(LOGGER.warn);
    },
    [debouncedSearch],
  );

  const performSearch = useCallback(
    (text?: string) => {
      const nextQuery = text ?? searchText;

      requestedText.current = nextQuery;
      debouncedSearch.cancel();
      debouncedSearch(nextQuery);

      if (text !== undefined) {
        setSearchText(text);
      }
    },
    [debouncedSearch, searchText],
  );

  // Phone device specific state
  const [searchBarOpen, setSearchBarOpen] = useState(false);
  const searchBarRef = useRef<SearchBarCommands>(undefined);

  useEffect(() => {
    if (searchText.trim().length < 1) {
      setHints([]);
      return;
    }

    // Responses can arrive out of order while typing, so only the one for the
    // current text may update the hints.
    let current = true;
    searchSuggestions(searchText)
      .then(nextHints => {
        if (current) {
          setHints(nextHints);
        }
      })
      .catch(LOGGER.warn);

    return () => {
      current = false;
    };
  }, [searchSuggestions, searchText]);

  // Kept in a ref so re-registering the native search bar on every keystroke
  // cannot drop its focus mid-input.
  const performSearchRef = useRef(performSearch);
  performSearchRef.current = performSearch;

  // Set when another part of the app opens the search, e.g. Siri.
  const initialQuery =
    useRoute<RouteProp<RootStackParamList, "Search">>().params?.initialQuery;
  useEffect(() => {
    if (!initialQuery) {
      return;
    }
    // Filters of an earlier search would hide results of the new one.
    filtersRef.current = defaultSearchFilters;
    setFilters(defaultSearchFilters);
    performSearchRef.current(initialQuery);

    // On a freshly opened screen the native search bar in the header mounts
    // after this effect, so the text is applied once its ref is there.
    let timer: ReturnType<typeof setTimeout> | undefined;
    const applyText = (attemptsLeft: number) => {
      if (searchBarRef.current) {
        searchBarRef.current.setText(initialQuery);
      } else if (attemptsLeft > 0) {
        timer = setTimeout(() => applyText(attemptsLeft - 1), 50);
      }
    };
    applyText(20);

    return () => clearTimeout(timer);
  }, [initialQuery]);

  useLayoutEffect(() => {
    if (Platform.isTV) {
      return;
    }

    navigation.setOptions({
      headerSearchBarOptions: {
        placeholder: t("search.placeholder"),
        onChangeText: event => setSearchText(event.nativeEvent.text),
        onSearchButtonPress: event => {
          // Android keeps the bar focused after submitting, and a focused bar
          // shows the suggestions instead of the results.
          searchBarRef.current?.blur();
          setSearchBarOpen(false);
          performSearchRef.current(event.nativeEvent.text);
        },
        textColor: theme.colors.textPrimary,
        headerIconColor: theme.colors.textPrimary,
        hintTextColor: theme.colors.textSecondary,
        hideWhenScrolling: false,
        // @ts-ignore
        ref: searchBarRef,
        onOpen: () => setSearchBarOpen(true),
        onFocus: () => setSearchBarOpen(true),
        onClose: () => setSearchBarOpen(false),
        onBlur: () => setSearchBarOpen(false),
      },
    });
  }, [navigation, t, theme]);

  const items = useMemo(
    () => arrangeSearchResults(parsedSearchResults, filters.type),
    [filters.type, parsedSearchResults],
  );
  const results = (
    <>
      {query.trim().length > 0 ? (
        <SearchFilterBar filters={filters} onChange={changeFilters} />
      ) : null}
      <SearchResultFeed
        error={error}
        fetchMore={fetchMore}
        filtered={hasActiveFilters(filters)}
        items={items}
        // A new list starts at the top instead of the old scroll position.
        key={JSON.stringify(toSearchFilters(filters))}
        loading={loading}
        query={query}
        reelGrid={filters.type === "shorts"}
      />
    </>
  );

  if (Platform.isTV) {
    return (
      <SearchBarScreen hints={hints} performSearch={performSearch}>
        {results}
      </SearchBarScreen>
    );
  }

  if (searchBarOpen) {
    return (
      <SearchBarSuggestions
        suggestions={hints}
        onSuggestionClick={text => {
          searchBarRef.current?.setText(text);
          searchBarRef.current?.blur();
          performSearch(text);
        }}
      />
    );
  }

  return (
    <View
      style={[
        styles.container,
        // The native search bar overlays the list on iOS.
        Platform.OS === "ios" ? {paddingTop: 100} : undefined,
      ]}>
      {results}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
});
