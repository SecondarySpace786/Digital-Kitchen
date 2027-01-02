/** Addresses that exist only inside a building. The Hub, its certificate and the devices accept no others. */
export const PRIVATE_NETWORKS = [["10.0.0.0", "255.0.0.0"], ["172.16.0.0", "255.240.0.0"], ["192.168.0.0", "255.255.0.0"], ["169.254.0.0", "255.255.0.0"], ["127.0.0.0", "255.0.0.0"]];
export const PRIVATE_NAMES = ["local", "localhost"];

const bytesOf = (ip: string) => ip.split(".").map(Number);
const isIp = (host: string) => /^\d{1,3}(\.\d{1,3}){3}$/.test(host) && bytesOf(host).every((n) => n <= 255);

export const isPrivateName = (host: string) =>
  isIp(host)
    ? PRIVATE_NETWORKS.some(([net, mask]) => bytesOf(host).every((byte, i) => (byte & bytesOf(mask)[i]) === bytesOf(net)[i]))
    : PRIVATE_NAMES.some((n) => host.toLowerCase() === n || host.toLowerCase().endsWith(`.${n}`));
