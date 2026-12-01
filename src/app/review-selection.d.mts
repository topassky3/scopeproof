type StorageProvider = () => Pick<Storage,'length'|'key'|'removeItem'>;
export function clearLegacySelections(storage:StorageProvider):{removed:number;complete:boolean};
