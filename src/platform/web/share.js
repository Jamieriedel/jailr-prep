// @ts-check
// Teilen über das System (iPad/iPhone, Android). Am Desktop meist nicht vorhanden.
export const canShare = () => typeof navigator.share === 'function';
export const share = (data) => navigator.share(data);
