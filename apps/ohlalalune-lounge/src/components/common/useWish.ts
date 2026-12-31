import { useEffect, useState } from "react";

import { director } from "@/api/director";

/** Whether this guest waits to hear about one show. */
export function useWish(showId: string) {
  const [isWished, setIsWished] = useState(false);
  useEffect(() => {
    let isGone = false;
    director.listShowWishes().then(
      ({ wishes }) => !isGone && setIsWished(wishes.some((wish) => wish.showId === showId)),
      () => {},
    );
    return () => {
      isGone = true;
    };
  }, [showId]);
  return { isWished, setIsWished };
}
