// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/// @notice Redeemable U7D backed by native Ethereum USDC held by this contract.
/// @dev The issuer must reconcile source-of-funds evidence before issuing. An
/// issuance reference identifies the approved settlement allocation in its records.
contract U7DReserveToken is ERC20, ReentrancyGuard {
    using SafeERC20 for IERC20;

    IERC20 public constant USDC = IERC20(0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48);
    address public immutable issuer;

    mapping(bytes32 => bool) public usedIssuanceReference;
    mapping(address => mapping(bytes32 => bool)) public usedRedemptionReference;

    error InvalidEnvironment();
    error InvalidIssuer();
    error UnauthorizedIssuer();
    error InvalidRequest();
    error DuplicateReference();
    error ReserveShortfall();
    error UnexpectedUSDCTransfer();

    event Issued(bytes32 indexed referenceId, address indexed recipient, uint256 amount);
    event Redeemed(bytes32 indexed referenceId, address indexed holder, uint256 amount);

    constructor(address approvedIssuer) ERC20("U7D", "U7D") {
        if (block.chainid != 1 || address(USDC).code.length == 0) revert InvalidEnvironment();
        if (approvedIssuer.code.length == 0 || approvedIssuer == address(USDC)) revert InvalidIssuer();
        issuer = approvedIssuer;
    }

    function decimals() public pure override returns (uint8) {
        return 6;
    }

    /// @notice Fund and issue in a single transaction. Any failed check rolls back both.
    function issue(address recipient, uint256 amount, bytes32 referenceId) external nonReentrant {
        if (msg.sender != issuer) revert UnauthorizedIssuer();
        if (amount == 0 || referenceId == bytes32(0) || recipient == address(0) || recipient == address(this)) {
            revert InvalidRequest();
        }
        if (usedIssuanceReference[referenceId]) revert DuplicateReference();

        uint256 reserveBefore = USDC.balanceOf(address(this));
        if (reserveBefore < totalSupply()) revert ReserveShortfall();
        usedIssuanceReference[referenceId] = true;
        USDC.safeTransferFrom(msg.sender, address(this), amount);
        uint256 reserveAfter = USDC.balanceOf(address(this));
        if (reserveAfter != reserveBefore + amount) revert UnexpectedUSDCTransfer();

        if (reserveAfter < totalSupply() + amount) revert ReserveShortfall();
        _mint(recipient, amount);
        emit Issued(referenceId, recipient, amount);
    }

    /// @notice Burn caller-owned U7D and deliver the same number of USDC units to the caller.
    function redeem(uint256 amount, bytes32 referenceId) external nonReentrant {
        if (amount == 0 || referenceId == bytes32(0)) revert InvalidRequest();
        if (usedRedemptionReference[msg.sender][referenceId]) revert DuplicateReference();

        uint256 reserveBefore = USDC.balanceOf(address(this));
        if (reserveBefore < totalSupply()) revert ReserveShortfall();
        uint256 holderBalanceBefore = USDC.balanceOf(msg.sender);
        usedRedemptionReference[msg.sender][referenceId] = true;
        _burn(msg.sender, amount);
        USDC.safeTransfer(msg.sender, amount);

        uint256 reserveAfter = USDC.balanceOf(address(this));
        if (reserveAfter != reserveBefore - amount || USDC.balanceOf(msg.sender) != holderBalanceBefore + amount) {
            revert UnexpectedUSDCTransfer();
        }
        if (reserveAfter < totalSupply()) revert ReserveShortfall();
        emit Redeemed(referenceId, msg.sender, amount);
    }

    /// @notice Raw on-chain collateral and liabilities. Eligibility is evaluated separately.
    function reserveStatus() external view returns (uint256 usdcBalance, uint256 u7dSupply) {
        return (USDC.balanceOf(address(this)), totalSupply());
    }

    /// @dev Sending U7D to the reserve contract would strand the holder's claim.
    function _update(address from, address to, uint256 value) internal override {
        if (to == address(this)) revert InvalidRequest();
        super._update(from, to, value);
    }
}
