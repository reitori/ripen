// Google's calendar service still gives the colors that Google Calendar had years ago. Its pages show newer ones under
// the same names, so Ripen goes by those. Colors that a person mixed at Google are given as they are.

/** The colors for one event, by number, from Lavender to Tomato. */
const EVENTS = ['#7986CB', '#33B679', '#8E24AA', '#E67C73', '#F6BF26', '#F4511E', '#039BE5', '#616161', '#3F51B5', '#0B8043', '#D50000'];
/** The colors for a whole calendar, from Cocoa to Amethyst: the old one, and the one on Google's pages. */
const CALENDARS = new Map(Object.entries({
  '#ac725e': '#795548', '#d06b64': '#E67C73', '#f83a22': '#D50000', '#fa573c': '#F4511E', '#ff7537': '#EF6C00', '#ffad46': '#F09300',
  '#42d692': '#009688', '#16a765': '#0B8043', '#7bd148': '#7CB342', '#b3dc6c': '#C0CA33', '#fbe983': '#E4C441', '#fad165': '#F6BF26',
  '#92e1c0': '#33B679', '#9fe1e7': '#039BE5', '#9fc6e7': '#4285F4', '#4986e7': '#3F51B5', '#9a9cff': '#7986CB', '#b99aff': '#B39DDB',
  '#c2c2c2': '#616161', '#cabdbf': '#A79B8E', '#cca6ac': '#AD1457', '#f691b2': '#D81B60', '#cd74e6': '#8E24AA', '#a47ae2': '#9E69AF',
}));
const real = (color) => (/^#[0-9a-f]{6}$/i.test(color) ? color : null);

export const calendarColor = (color) => CALENDARS.get(String(color).toLowerCase()) || real(color);
/** The color somebody gave one event, or null when it has the one of its calendar. `labels` are the calendar's own, which go first. */
export const eventColor = ({ colorId, eventLabelId }, labels) => real(labels.get(eventLabelId)) || EVENTS[colorId - 1] || null;
