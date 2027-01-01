import assert from "node:assert/strict";
import test from "node:test";

import {
  addAccount,
  emptyAccountData,
  FIRST_ACCOUNT_ID,
  getActiveAccount,
  getActiveAccountKey,
  markNeedsSignIn,
  migrateAccountData,
  parseLaunchAccount,
  removeAccount,
  resolveLaunchAccount,
  setActiveAccount,
  setActiveChannel,
  updateCredentials,
} from "../src/utils/accountStore.ts";

const tokens = name => ({
  access_token: `access-${name}`,
  refresh_token: `refresh-${name}`,
  expires: 1,
});

const ANNA = {name: "Anna", handle: "@anna"};
const BEN = {name: "Ben", handle: "@ben"};

function twoAccounts() {
  const data = addAccount(
    addAccount(emptyAccountData, tokens("anna"), ANNA),
    tokens("ben"),
    BEN,
  );
  return {data, anna: data.accounts[0].id, ben: data.accounts[1].id};
}

test("the former single account stays signed in with its channel", () => {
  const activeChannel = {pageId: "123", name: "Brand"};
  const data = migrateAccountData({
    accounts: [{credentials: tokens("old")}],
    activeChannel,
  });

  assert.equal(data.version, 2);
  assert.deepEqual(getActiveAccount(data), {
    id: FIRST_ACCOUNT_ID,
    credentials: tokens("old"),
    activeChannel,
  });
  assert.equal("activeChannel" in data, false);
  assert.equal(migrateAccountData(data), data);
});

test("nothing stored, or a signed-out legacy entry, migrates to no account", () => {
  for (const stored of [undefined, null, {accounts: []}, {accounts: [{}]}]) {
    const data = migrateAccountData(stored);
    assert.deepEqual(data.accounts, []);
    assert.equal(getActiveAccount(data), undefined);
  }
});

test("a new sign-in is added and becomes active", () => {
  const {data, anna, ben} = twoAccounts();

  assert.equal(data.accounts.length, 2);
  assert.notEqual(anna, ben);
  assert.equal(data.activeAccountId, ben);
  assert.equal(getActiveAccount(setActiveAccount(data, anna)).name, "Anna");
  assert.equal(setActiveAccount(data, "unknown"), data);
});

test("a token refresh only reaches its own account", () => {
  const {data, anna} = twoAccounts();
  const next = updateCredentials(data, anna, tokens("new"));

  assert.deepEqual(next.accounts[0].credentials, tokens("new"));
  assert.deepEqual(next.accounts[1], data.accounts[1]);
  assert.equal(next.activeAccountId, data.activeAccountId);
  // A refresh that finishes after the account was removed is dropped.
  const removed = removeAccount(data, anna);
  assert.deepEqual(
    updateCredentials(removed, anna, tokens("late")).accounts,
    removed.accounts,
  );
});

test("removing the active account signs out instead of switching", () => {
  const {data, anna, ben} = twoAccounts();
  const signedOut = removeAccount(data, ben);

  assert.equal(signedOut.activeAccountId, undefined);
  assert.deepEqual(
    signedOut.accounts.map(({id}) => id),
    [anna],
  );
  assert.equal(removeAccount(data, anna).activeAccountId, ben);
  assert.equal(removeAccount(data, "unknown"), data);
});

test("signing in to a stored account renews its entry", () => {
  const {data, anna} = twoAccounts();
  const channel = {pageId: "1", name: "Brand"};
  const revoked = markNeedsSignIn(
    setActiveChannel(data, anna, channel),
    anna,
    tokens("anna"),
  );
  const renewed = addAccount(revoked, tokens("new"), {
    name: "Anna B.",
    handle: "@Anna",
  });

  assert.equal(renewed.accounts.length, 2);
  assert.equal(renewed.activeAccountId, anna);
  const account = getActiveAccount(renewed);
  assert.deepEqual(account.credentials, tokens("new"));
  assert.equal(account.name, "Anna B.");
  assert.equal(account.needsSignIn, undefined);
  assert.deepEqual(account.activeChannel, channel);
});

test("signing in again renews an entry whose handle is unknown", () => {
  const migrated = migrateAccountData({
    accounts: [{credentials: tokens("old")}],
  });
  const revoked = markNeedsSignIn(migrated, FIRST_ACCOUNT_ID, tokens("old"));

  const renewed = addAccount(revoked, tokens("new"), ANNA, FIRST_ACCOUNT_ID);
  assert.equal(renewed.accounts.length, 1);
  assert.equal(renewed.accounts[0].id, FIRST_ACCOUNT_ID);

  // A known handle that differs means somebody else signed in.
  const other = addAccount(renewed, tokens("ben"), BEN, FIRST_ACCOUNT_ID);
  assert.equal(other.accounts.length, 2);
});

test("accounts without a handle are never merged", () => {
  const data = addAccount(
    addAccount(emptyAccountData, tokens("a"), {name: "Same"}),
    tokens("b"),
    {name: "Same"},
  );
  assert.equal(data.accounts.length, 2);
});

test("rejected tokens keep the entry and sign out only the affected account", () => {
  const {data, anna, ben} = twoAccounts();

  assert.equal(
    markNeedsSignIn(data, anna, tokens("anna")).activeAccountId,
    ben,
  );
  const next = markNeedsSignIn(data, ben, tokens("ben"));
  assert.equal(next.activeAccountId, undefined);
  assert.equal(next.accounts[1].needsSignIn, true);
  // A rejection of tokens that were replaced meanwhile is outdated.
  assert.equal(markNeedsSignIn(data, ben, tokens("older")), data);
});

test("an account gets its id back after signing out and in", () => {
  const {data, anna} = twoAccounts();
  const signedOut = removeAccount(data, anna);

  // The handle itself must not stay behind.
  assert.ok(!JSON.stringify(signedOut).includes("anna"));
  const back = addAccount(signedOut, tokens("again"), ANNA);
  assert.equal(back.activeAccountId, anna);
  assert.deepEqual(back.retiredIds, {});
});

test("the account key follows the brand channel", () => {
  const {data, ben} = twoAccounts();

  assert.equal(getActiveAccountKey(data), ben);
  const asBrand = setActiveChannel(data, ben, {pageId: "42", name: "Brand"});
  assert.equal(getActiveAccountKey(asBrand), "42");
  assert.equal(getActiveAccountKey(emptyAccountData), undefined);
});

test("the launch asks only when there is a choice", () => {
  const {data, ben} = twoAccounts();
  const single = addAccount(emptyAccountData, tokens("anna"), ANNA);

  assert.deepEqual(resolveLaunchAccount(data, undefined), {data, ask: true});
  assert.deepEqual(resolveLaunchAccount(data, "last"), {data, ask: false});
  assert.equal(data.activeAccountId, ben);
  for (const few of [single, emptyAccountData]) {
    assert.deepEqual(resolveLaunchAccount(few, "ask"), {data: few, ask: false});
  }
});

test("a fixed launch account replaces the one used last", () => {
  const {data, anna} = twoAccounts();

  const launch = resolveLaunchAccount(data, anna);
  assert.equal(launch.ask, false);
  assert.equal(launch.data.activeAccountId, anna);

  // It cannot start without a new sign-in, or after it was removed.
  const expired = markNeedsSignIn(data, anna, tokens("anna"));
  assert.equal(resolveLaunchAccount(expired, anna).ask, true);
  const three = addAccount(data, tokens("clara"), {handle: "@clara"});
  const removed = removeAccount(three, anna);
  assert.equal(resolveLaunchAccount(removed, anna).ask, true);
  assert.equal(parseLaunchAccount(removed, anna), "ask");
  assert.equal(parseLaunchAccount(data, anna), anna);
});
