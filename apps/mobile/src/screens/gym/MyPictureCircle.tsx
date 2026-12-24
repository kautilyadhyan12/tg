import { useState } from "react";
import { Image, StyleSheet } from "react-native";
import { myPictureFilePath } from "@app/shared";
import { Avatar } from "../../look/Card";
import { useMyPicture } from "./myPicture";
import { usePictureFile } from "./usePersonPicture";

/** The person's own photo on this phone, on a page of theirs that is no business's (44d); null for none, or until it has come. */
export function useMyPictureFile(asking: boolean): string | null {
  const pictureId = useMyPicture(asking)?.pictureId ?? null;
  return usePictureFile(pictureId === null ? null : myPictureFilePath(pictureId), pictureId);
}

/** The person holding the phone on their own pages: their own photo in `Avatar`'s shape, or their letter. */
export function MyAvatar({ name, size }: { name: string; size: number }) {
  const uri = useMyPictureFile(true);
  const [broken, setBroken] = useState<string | null>(null);
  if (uri === null || uri === broken) return <Avatar name={name} size={size} />;
  return (
    <Image
      testID="my-picture"
      source={{ uri }}
      resizeMode="cover"
      accessible={false}
      onError={() => {
        setBroken(uri);
      }}
      style={[styles.picture, { width: size, height: size, borderRadius: Math.round(size * 0.3) }]}
    />
  );
}

const styles = StyleSheet.create({
  picture: { flexShrink: 0 },
});
