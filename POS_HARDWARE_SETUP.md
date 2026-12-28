# POS_HARDWARE_SETUP.md

## Thermal Printers & Cash Drawers
1. **Browser Printing (Default):** Works out-of-the-box with any USB/Bluetooth/LAN thermal printer installed as a system printer (58mm or 80mm paper width). Disable browser headers/footers for clean receipts.
2. **USB Barcode Scanners:** Plug-and-play HID keyboard-mode scanners work automatically when the POS search bar is focused (`F2`). Pressing `Enter` on an exact/single match adds the item directly to the cart.
3. **Customer-Facing Display:** Click **Customer Screen** in the POS toolbar to open `/pos/display` on a second monitor or tablet. It stays synchronized automatically with the cashier's active cart.
4. **Silent Auto-Print & Cash Drawer Kick (Optional):** For unattended silent ESC/POS printing or RJ11 cash drawer pulse, install a local print bridge (e.g. QZ Tray or Electron print agent) paired with your counter terminal.
