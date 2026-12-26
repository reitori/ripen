// What the home screen does with the things you have earned. A theme picks one
// by name with "scene": { "type": "pile" }. A scene is a class that takes the
// canvas and has sync(), setActive(on) and destroy().
import { Archipelago } from './archipelago.js';
import { Pile } from './pile.js';
import { Sky } from './sky.js';
import { Web } from './web.js';

export const SCENES = { pile: Pile, archipelago: Archipelago, sky: Sky, web: Web };
