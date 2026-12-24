import { withAccount } from "@/app/lib/account-api";
import { addressInput, addressNotFound, saveAddresses } from "@/app/lib/addresses";
import { readJsonBody } from "@/app/lib/http";
import { toPublicUser } from "@/app/models/user";
import { accountLimit, LIMITS } from "@/app/lib/rate-limit";

// Edits an address. Only the fields sent change; isDefault: true makes it the default.
export async function PATCH(request: Request, ctx: RouteContext<"/api/account/addresses/[id]">) {
  const { id } = await ctx.params;
  const body = await readJsonBody(request);
  if (body instanceof Response) return body;

  return withAccount(async (user) => {
    const limited = await accountLimit([LIMITS.accountEditsPerAccount], user._id, "You've changed your account a lot just now.");
    if (limited) return limited;
    if (!user.addresses.some((address) => String(address._id) === id)) return addressNotFound();
    const makeDefault = body.isDefault === true;
    await saveAddresses(user, (addresses) =>
      addresses.map((address) =>
        String(address._id) === id
          ? { ...address, ...addressInput(body), isDefault: makeDefault || address.isDefault }
          : { ...address, isDefault: makeDefault ? false : address.isDefault },
      ),
    );
    return Response.json({ addresses: toPublicUser(user).addresses });
  });
}

// Removes an address. If it was the default, the next one takes over.
export async function DELETE(_request: Request, ctx: RouteContext<"/api/account/addresses/[id]">) {
  const { id } = await ctx.params;
  return withAccount(async (user) => {
    const limited = await accountLimit([LIMITS.accountEditsPerAccount], user._id, "You've changed your account a lot just now.");
    if (limited) return limited;
    if (!user.addresses.some((address) => String(address._id) === id)) return addressNotFound();
    await saveAddresses(user, (addresses) => addresses.filter((address) => String(address._id) !== id));
    return Response.json({ addresses: toPublicUser(user).addresses });
  });
}
