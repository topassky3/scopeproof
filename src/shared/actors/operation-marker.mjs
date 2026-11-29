// Operation correlation, not a person identifier or proof of anonymization.
export const isOperationMarker=value=>typeof value==='string'&&/^operation\/[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(value);
