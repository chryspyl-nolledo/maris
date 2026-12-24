function enableSidePanelOnClick() {
  if (chrome.sidePanel && chrome.sidePanel.setPanelBehavior) {
    chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(console.error);
  }
}

enableSidePanelOnClick();

chrome.runtime.onInstalled.addListener(() => {
  enableSidePanelOnClick();
});
