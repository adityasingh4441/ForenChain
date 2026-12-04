// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

contract EvidenceRegistry {
    address public immutable registrar;
    mapping(bytes32 evidenceId => bytes32 fileHash) private evidenceHashes;

    error Unauthorized();
    error InvalidRecord();
    error AlreadyRegistered();

    event EvidenceRegistered(
        bytes32 indexed evidenceId,
        bytes32 indexed fileHash,
        address indexed registeredBy,
        uint256 timestamp
    );

    constructor() {
        registrar = msg.sender;
    }

    function registerEvidence(bytes32 evidenceId, bytes32 fileHash) external {
        if (msg.sender != registrar) revert Unauthorized();
        if (evidenceId == bytes32(0) || fileHash == bytes32(0)) revert InvalidRecord();
        if (evidenceHashes[evidenceId] != bytes32(0)) revert AlreadyRegistered();

        evidenceHashes[evidenceId] = fileHash;
        emit EvidenceRegistered(evidenceId, fileHash, msg.sender, block.timestamp);
    }

    function getEvidenceHash(bytes32 evidenceId) external view returns (bytes32) {
        return evidenceHashes[evidenceId];
    }
}
