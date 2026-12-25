/** A web page may not choose the speaker on an iPhone or in Safari, so it says where the device does that. */
export function speakerHint({
  userAgent,
  maxTouchPoints,
}: Pick<Navigator, 'userAgent' | 'maxTouchPoints'>): string {
  // An iPad says that it is a Mac.
  if (/iPhone|iPad/.test(userAgent) || (/Mac/.test(userAgent) && maxTouchPoints > 1))
    return 'For AirPlay or Bluetooth, lock the phone and tap the speaker sign in the box with the music. Control Center has it too.';
  if (/Mac/.test(userAgent))
    return 'For AirPlay or Bluetooth, open Control Center in the menu bar and choose the speaker under Sound.';
  return 'For Bluetooth, connect the speaker in the settings of this device.';
}
