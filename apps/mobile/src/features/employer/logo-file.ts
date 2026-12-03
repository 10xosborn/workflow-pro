// The web QA build's logo pieces: the browser's file chooser, and the picture resized and saved as
// PNG by the browser. logo-file.native.ts is the phone's.
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';

import { logoResize, type PickedLogo } from './logo';

export async function pickLogo(): Promise<PickedLogo> {
  const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: false, quality: 1 });
  const asset = result.canceled ? undefined : result.assets[0];
  if (!asset || asset.width === 0 || asset.height === 0) return { status: 'cancelled' };
  const context = ImageManipulator.manipulate(asset.uri);
  const size = logoResize(asset.width, asset.height);
  if (size) context.resize(size);
  const image = await context.renderAsync();
  const saved = await image.saveAsync({ format: SaveFormat.PNG });
  return { status: 'picked', uri: saved.uri };
}

export async function logoBytes(uri: string): Promise<ArrayBuffer> {
  return (await fetch(uri)).arrayBuffer();
}
