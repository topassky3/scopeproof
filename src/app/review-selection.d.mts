type StorageProvider = () => Pick<Storage,'length'|'key'|'removeItem'>;
export function clearLegacySelections(storage:StorageProvider):number;
