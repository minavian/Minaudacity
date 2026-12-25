import { hush } from './hush.js'
import { move } from './move.js'
import { ink } from './ink.js'
import { aperture } from './aperture.js'
import { breath } from './breath.js'

// how the sentence and the record button turn into the tracks. each one gets the parts of simple.js and gives back
// set(up) all of it at once, go(up, how) on its way, enter() the first look, stop() takes away what it brought.
// write() cuts the words the way it needs them, before(up) comes while everything still stands
export const STARTS = [
  { title: 'Words become sound', value: 'hush', make: hush },
  { title: 'One move', value: 'move', make: move },
  { title: 'Ink', value: 'ink', make: ink },
  { title: 'Aperture', value: 'aperture', make: aperture },
  { title: 'Breath', value: 'breath', make: breath }
]
export const startOf = name => STARTS.find(s => s.value === name) ?? STARTS[0]
