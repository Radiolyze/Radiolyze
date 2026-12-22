import { useState } from "react";
import { authClient } from "@/services/authClient";

export interface UseSignerResult {
  /** Who will sign, or an empty string while that is unknown. */
  signer: string;
  isLoggedIn: boolean;
  /** The name typed in; only asked for without a login. */
  name: string;
  setName: (name: string) => void;
}

/**
 * Who signs an approval or an addendum: whoever is logged in.
 *
 * The backend takes the signer from the session and ignores any name sent along.
 * Only an installation without a login asks for one.
 */
export function useSigner(): UseSignerResult {
  const [name, setName] = useState("");
  const username = authClient.getUser()?.username;
  return { signer: username ?? name.trim(), isLoggedIn: Boolean(username), name, setName };
}
