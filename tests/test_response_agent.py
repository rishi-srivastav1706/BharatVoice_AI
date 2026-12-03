from app.agents.response_agent import generate_response


def main():
    user_message = "Hi, my name is Rishi. aap apne bare mein bataiye"

    print("User:", user_message)
    print("\nGenerating BharatVoice AI response...\n")

    try:
        answer = generate_response(
            user_message=user_message,
            language_code="en-IN"
        )

        print("BharatVoice AI:", answer)

    except Exception as exc:
        print("Error:", exc)


if __name__ == "__main__":
    main()