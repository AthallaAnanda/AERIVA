export type WidgetSnapshot = {
  updatedAt: string;
  area?: string;
  air: number | null;
  rain: number | null;
  next?: string;
  activity: string;
};
export function registerForecastWidget() {}
export async function publishForecastWidget(_data: WidgetSnapshot | null) {}
