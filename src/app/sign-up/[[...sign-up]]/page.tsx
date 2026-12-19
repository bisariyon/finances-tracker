import { SignUp } from '@clerk/nextjs';

export default function SignUpPage() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-[#f7f8fa]">
      <div className="w-full max-w-md px-4">
        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center w-12 h-12 rounded-full bg-[#00b386]/10 border border-[#00b386]/25 text-[#00b386] font-bold text-xl mb-4">
            ₹
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-[#181a20]">Fintrack</h1>
          <p className="text-[#5e6472] text-sm mt-1.5">Start tracking your finances cleanly</p>
        </div>
        <SignUp
          appearance={{
            variables: {
              colorPrimary: '#00b386',
              colorBackground: '#ffffff',
              colorInput: '#f7f8fa',
              borderRadius: '12px',
            },
          }}
        />
      </div>
    </div>
  );
}
