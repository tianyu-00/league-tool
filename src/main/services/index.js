// Service layer: the only place that combines LCU + SGP and the only API the
// IPC handlers use. Add services here as features land.
import { createLcuClient } from '../lcu/client.js'
import { LcuConnection } from '../lcu/connection.js'
import { createConnectionService } from './connection-service.js'

export function createServices() {
  const lcu = createLcuClient()
  const connection = new LcuConnection({ client: lcu })

  return {
    connection: createConnectionService({ connection }),
  }
}

/** @typedef {ReturnType<typeof createServices>} Services */
