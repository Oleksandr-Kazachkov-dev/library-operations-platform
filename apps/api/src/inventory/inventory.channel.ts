const inventoryChannel = 'library:inventory:changed';
export const liveInventoryChannel = () => process.env.LIBRARY_INVENTORY_CHANNEL ?? inventoryChannel;
