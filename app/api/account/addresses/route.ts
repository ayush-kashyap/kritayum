import { withAccount } from "@/app/lib/account-api";
import { addressInput, saveAddresses } from "@/app/lib/addresses";
import { readJsonBody } from "@/app/lib/http";
import { toPublicUser } from "@/app/models/user";
import { accountLimit, LIMITS } from "@/app/lib/rate-limit";

// Adds a delivery address. The first one, or one sent with isDefault, becomes the default.
export async function POST(request: Request) {
  const body = await readJsonBody(request);
  if (body instanceof Response) return body;

  return withAccount(async (user) => {
    const limited = await accountLimit([LIMITS.accountEditsPerAccount], user._id, "You've changed your account a lot just now.");
    if (limited) return limited;
    const makeDefault = body.isDefault === true || user.addresses.length === 0;
    await saveAddresses(user, (addresses) => [
      ...addresses.map((address) => ({ ...address, isDefault: makeDefault ? false : address.isDefault })),
      { ...addressInput(body), isDefault: makeDefault },
    ]);
    return Response.json({ addresses: toPublicUser(user).addresses }, { status: 201 });
  });
}
