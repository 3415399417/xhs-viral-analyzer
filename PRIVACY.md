# Xiaohongshu Viral Analyzer — Privacy Policy

## What Data Is Sent To DeepSeek

When you use an AI analysis feature, the extension sends the text needed for that specific analysis to the DeepSeek Chat API (`api.deepseek.com`). This may include:

- Xiaohongshu note title and body text extracted from the active tab
- Search-result note titles and visible interaction counts selected for batch analysis
- Text that you manually paste into the side panel
- Items you add to the local analysis basket and then choose to analyze

The extension sends this data only after you explicitly choose an analysis action.

## What Data Is Sent To OCR.space

The Pro image-note analysis feature lets you upload, drag, or paste screenshots. When you click the OCR action, the selected image is sent to OCR.space (`api.ocr.space`) only for text recognition. The recognized text is returned to the extension so you can review or edit it before AI analysis.

If you configure an OCR.space API key in the settings page, it is stored locally in Chrome extension storage and used only for OCR.space requests. If no OCR key is configured, the extension may use OCR.space's public test key for limited testing. The extension limits uploaded images to 1 MB to better match OCR.space free-key testing constraints.

## API Key

Your DeepSeek API key is stored locally in Chrome extension storage (`chrome.storage.local`). It is used only to authenticate requests to DeepSeek's API endpoint and is not sent to any server controlled by this extension developer.

## Local Storage

The extension stores the following data locally on your device:

- Your DeepSeek API key
- Your OCR.space API key, if configured
- Daily usage count and reset date
- Short-lived local analysis cache
- Analysis basket items that you add manually

The local cache is used to speed up repeated analysis and reduce duplicate API calls. It is not uploaded to any server controlled by this extension developer.

## What We Do Not Collect

- We do not collect personal information for advertising.
- We do not track browsing history.
- We do not use analytics or third-party tracking.
- We do not sell or share user data.
- We do not continuously monitor webpages.

## Data Processing

The extension requests temporary access to the active tab only when you ask it to analyze a page or search result. It injects a local content script to extract readable text from the active Xiaohongshu page, then sends only the selected analysis input to DeepSeek.

For screenshot OCR, the extension processes only images you explicitly upload, drag, or paste into the side panel.

## Data Deletion

You can remove locally stored data by:

1. Clearing the API key in the extension settings.
2. Clearing the analysis basket from the side panel.
3. Removing the extension from Chrome.

_Last updated: 2026-06-16_
