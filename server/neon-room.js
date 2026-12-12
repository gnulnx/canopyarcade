import { RaceRoom } from '../src/neon/room.js'

export class NeonRoom extends RaceRoom {
  join(ws) {
    const rider = this.enter((message) => {
      if (ws.readyState === 1 && ws.bufferedAmount < 65536) ws.send(JSON.stringify(message))
    })
    if (!rider) {
      ws.close(1000, this.seats.includes(null) ? 'Race in progress' : 'Starting grid full')
      return
    }
    ws.on('message', (raw) => {
      if (raw.length > 768) return ws.close(1009)
      let message
      try {
        message = JSON.parse(raw)
      } catch {
        return
      }
      rider.command(message)
    })
    ws.on('close', rider.leave)
  }
}
