export const simulatorAddress = (address: string) =>
  /^(success|bounce|complaint|ooto|suppressionlist)@simulator\.amazonses\.com$/.test(
    address,
  );
