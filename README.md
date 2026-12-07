# Swipe+

A Chrome extension that keeps track of your gift cards, store credit, prepaid cards, and rewards in one place. It shows balances, card numbers, PINs, and expiry dates, reminds you before cards expire, and lets you know when you're on a store's website and have a card you can use there.

Everything is stored locally in your browser. Nothing is uploaded.

## Features
- Track cards. Save a card's name, type, balance, card number, PIN, store website, and expiry date.
- Record purchases. Enter a purchase amount and click Subtract to lower the balance. The card's use count goes up each time.
- Sort and filter. Sort by expiring soonest, highest balance, most used, type, or name.
- Expiry reminders. Notifications at 30 days, 7 days, and the last day before a card expires. Cards that expire today stay on screen until you dismiss them.
- Badge count. The toolbar icon shows how many cards expire within the next 7 days.
- Store-page reminders. When you open a store's website and you have a card for it with a balance left, Swipe+ shows a notification. It reminds you at most once per card per day.
- "Use here" highlight. When the current tab is a store that matches one of your cards, that card moves to the top of the list with a "Use here" label.
- Copy numbers. Copy a card number or PIN with one click.
- Export and import. Back up your cards to a JSON file or move them to another browser.
- Pop-out window. Open the wallet in its own window so it stays open while you shop.
- Installing (developer mode)

This extension isn't on the Chrome Web Store, so you load it manually.

## Download or clone this repository.
Open Chrome and go to chrome://extensions.
Turn on Developer mode (top right).
Click Load unpacked.
Select the folder that contains manifest.json, which is UPDATED gift card extension 1122. Don't select the outer Swipe- folder, or Chrome will report "Manifest file is missing or unreadable."

To update after changing files, click the reload icon on the Swipe+ card in chrome://extensions.

## Using Swipe+

### Adding a card. 
Click the Swipe+ icon in the toolbar, then + Add a card. Fill in the name and balance at minimum. Add a store website such as target.com if you want the store-page reminders and "Use here" highlight. Expiry dates are optional but needed for expiry reminders.

### Using a card. 
Enter the amount you spent in the Purchase subtotal box on the card and click Subtract.

### Opening the wallet window. 
Click the ⧉ button in the header, or click a notification.

## Permissions
Permission	Why it's needed
storage	Saves your cards and reminder history in your browser.
tabs	Reads the current site's address to show "Use here" and store reminders.
alarms	Checks expiry dates every 3 hours.
notifications	Shows expiry and store-page reminders.

Swipe+ doesn't have access to page content, and it doesn't send your data anywhere.

## Files
UPDATED gift card extension 1122/
├── manifest.json   Extension settings and permissions
├── background.js   Expiry checks, store-page reminders, badge count, notifications
├── popup.html      Wallet layout
├── popup.css       Styles (light and dark mode)
├── popup.js        Card list, add/subtract/delete, sorting, import/export
└── icons/          Toolbar and notification icons (16, 32, 48, 128 px)

## Notes and limitations
Store matching uses the website you entered. A card saved for target.com also matches www.target.com and other subdomains, but not other domains like target.ca.
Reminders only fire while Chrome is running. Expiry checks run every 3 hours and also whenever you change your cards.
Data is stored per browser profile. Use Export cards to back up or move your data. Clearing your browser data will delete your cards.
Card numbers and PINs are stored unencrypted in local browser storage.
