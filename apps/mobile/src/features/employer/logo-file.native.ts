// The logo's phone pieces: a picture from the photos, through the system picker, resized and saved
// as PNG (logo.ts), and its bytes for the upload. logo-file.ts gives the web QA build's.
import { File } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';

import { logoResize, type PickedLogo } from './logo';

/** A logo from the photos, already resized; nothing when the person backs out. */
export async function pickLogo(): Promise<PickedLogo> {
  const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: false, quality: 1, exif: false });
  const asset = result.canceled ? undefined : result.assets[0];
  if (!asset || asset.width === 0 || asset.height === 0) return { status: 'cancelled' };
  const context = ImageManipulator.manipulate(asset.uri);
  const size = logoResize(asset.width, asset.height);
  if (size) context.resize(size);
  const image = await context.renderAsync();
  const saved = await image.saveAsync({ format: SaveFormat.PNG });
  return { status: 'picked', uri: saved.uri };
}

export const logoBytes = (uri: string): Promise<ArrayBuffer> => new File(uri).arrayBuffer();
