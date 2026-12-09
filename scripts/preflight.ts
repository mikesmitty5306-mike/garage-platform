import { coachConnectorMode } from '../src/lib/config'

for (const name of ['COACH_DB_API_URL', 'COACH_DB_PROVISIONING_SECRET'])
  console.log(name + (process.env[name]?.trim() ? ' is set' : ' is unset'))
console.log('Coach Database connector mode: ' + coachConnectorMode())
