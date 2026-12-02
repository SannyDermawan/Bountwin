# Third-party notices

Bountwin is MIT licensed (see [LICENSE](LICENSE)). It was written from scratch for the Aevum Builder Challenge #1 and does not include code from the Aevum Starter Kit. It builds on these projects:

| Project | Used for | License |
|---|---|---|
| [OpenZeppelin Contracts](https://github.com/OpenZeppelin/openzeppelin-contracts) 5.1 | `SafeERC20`, `ReentrancyGuard`, `IERC20` in the escrow and the budget; `ERC721URIStorage` in the identity registry | MIT |
| [ERC-8004 reference contracts](https://github.com/erc-8004/erc-8004-contracts) v2.0.0 (commit `b9e466c`) | `contracts/src/erc8004/IdentityRegistry.sol` and `ReputationRegistry.sol` are non-upgradeable ports of `IdentityRegistryUpgradeable` and `ReputationRegistryUpgradeable`: same function and event ABI, without the proxy, the owner and the upgrade path, without `setAgentWallet` and feedback responses | MIT |
| [forge-std](https://github.com/foundry-rs/forge-std) | Contract tests and deploy script | MIT or Apache-2.0 |
| [Foundry](https://github.com/foundry-rs/foundry) | Build, test, deploy, verify | MIT or Apache-2.0 |
| [Next.js](https://github.com/vercel/next.js) and [React](https://github.com/facebook/react) | Web app | MIT |
| [viem](https://github.com/wevm/viem) | Chain reads, wallet calls, hashing | MIT |
| [Tailwind CSS](https://github.com/tailwindlabs/tailwindcss) | Styling | MIT |
| [Motion](https://github.com/motiondivision/motion) | UI animation | MIT |
| [Lucide](https://github.com/lucide-icons/lucide) | Icons | ISC |
| [Geist](https://github.com/vercel/geist-font) | Typeface | SIL Open Font License 1.1 |
| [Vitest](https://github.com/vitest-dev/vitest) | Unit tests | MIT |
| [Playwright](https://github.com/microsoft/playwright) | End-to-end tests and README captures | Apache-2.0 |
| [Pillow](https://github.com/python-pillow/Pillow) | Building the README GIF | MIT-CMU |

The QDay logo in the footer is QDay's mark, used only to show that the app runs on QDay Aevum. tUSD8 is QDay's test stablecoin.
