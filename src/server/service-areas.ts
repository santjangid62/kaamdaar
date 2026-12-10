import { findActiveServiceAreasAtPoint } from "./db";

export async function isInsideConfiguredServiceArea(
  point: { lat: number; lng: number },
  serviceId?: string,
): Promise<boolean> {
  const areas = await findActiveServiceAreasAtPoint(point);
  return areas.some((area) => {
    const supported = Array.isArray(area.supportedServices) ? area.supportedServices : [];
    return supported.length === 0 || !serviceId || supported.includes(serviceId);
  });
}

/** Polygon enforcement is opt-in until Operations uploads approved Jaipur boundaries. */
export function serviceAreaPolygonEnforcementEnabled(): boolean {
  return process.env.SERVICE_AREA_POLYGONS_ENABLED === "true";
}
