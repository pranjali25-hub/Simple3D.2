export const MODEL_STEP = 0.01;

export function roundMeasure(value) {
  const magnitude = Math.abs(value);
  return Math.sign(value) * (Math.round((magnitude + magnitude * Number.EPSILON) * 100) / 100);
}
export const formatMeasure = value => roundMeasure(value).toFixed(2);
