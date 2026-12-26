// labels of the fields that are still empty, from pairs of label and value
export const missingFields = fields => fields.filter(([, value]) => !String(value ?? "").trim()).map(([label]) => label).join(", ");
