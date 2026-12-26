import { Aptos, AptosConfig, Network, Account, Ed25519PrivateKey } from "@aptos-labs/ts-sdk";
import 'dotenv/config';

const APTOS_NETWORK = process.env.APTOS_NETWORK || Network.LOCAL;

const aptosConfig = new AptosConfig({ network: APTOS_NETWORK });
const aptos = new Aptos(aptosConfig);

let serverAccount = null;
let moduleAddress = null;

const getServerAccount = () => {
    if (serverAccount && moduleAddress) {
        return { serverAccount, moduleAddress };
    }

    const serverPrivateKey = process.env.SERVER_WALLET_PRIVATE_KEY;
    if (!serverPrivateKey) {
        throw new Error(
            'SERVER_WALLET_PRIVATE_KEY is not set. Aptos on-chain operations require a server wallet private key.'
        );
    }

    const privateKey = new Ed25519PrivateKey(serverPrivateKey);
    serverAccount = Account.fromPrivateKey({ privateKey });
    moduleAddress = serverAccount.accountAddress.toString();
    return { serverAccount, moduleAddress };
};

export const createProposalOnChain = async (applicant, requestedAmount, description) => {
    let account;
    let MODULE_ADDRESS;
    try {
        ({ serverAccount: account, moduleAddress: MODULE_ADDRESS } = getServerAccount());
    } catch (error) {
        console.error("Aptos server wallet is not configured:", error.message);
        return { success: false, error };
    }

    const transaction = await aptos.transaction.build.simple({
        sender: account.accountAddress,
        data: {
            function: `${MODULE_ADDRESS}::aidefund::create_proposal`,
            functionArguments: [
                applicant,
                Buffer.from(description, 'utf-8'),
                requestedAmount * 10**8,
            ],
        },
    });

    try {
        const committedTx = await aptos.signAndSubmitTransaction({
            signer: account,
            transaction,
        });

        // FIX: Capture the result of waitForTransaction in a new variable.
        const transactionResponse = await aptos.waitForTransaction({ transactionHash: committedTx.hash });

        // FIX: Now, find the event on the new `transactionResponse` object.
        const event = transactionResponse.events.find(
            (e) => e.type === `${MODULE_ADDRESS}::aidefund::ProposalCreatedEvent`
        );

        if (event) {
            return { success: true, onChainId: parseInt(event.data.proposal_id, 10) };
        } else {
            throw new Error("ProposalCreatedEvent not found in transaction events.");
        }
    } catch (error) {
        console.error("Failed to create proposal on-chain:", error);
        return { success: false, error };
    }
};
