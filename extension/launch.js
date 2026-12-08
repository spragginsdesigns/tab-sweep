// A regular tab stays alive while Chrome opens its native menus.
chrome.action.onClicked.addListener(async () => {
  const url = chrome.runtime.getURL("review.html");
  const [review] = await chrome.runtime.getContexts({documentUrls: [url], contextTypes: ["TAB"]});
  if (review && review.tabId >= 0) {
    await chrome.windows.update(review.windowId, {focused: true});
    await chrome.tabs.update(review.tabId, {active: true});
    await chrome.tabs.sendMessage(review.tabId, {action: "refresh"}).catch(() => {});
  } else {
    await chrome.tabs.create({url});
  }
});
