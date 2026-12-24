export const HUB_ORIGIN = 'http://127.0.0.1:8100'
export const HUB_PARTITION = 'orca-local-resource-hub'
export function resourceHubUrl(graph: boolean) {
  return `${HUB_ORIGIN}/${graph ? 'graph' : ''}?source=orca`
}
